import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { WebSocketServer } from 'ws';
import { KiranaSyncStore, normalizeShopCode } from './db.js';
import { dispatchWhatsAppPayload } from './whatsappHandler.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');

export function createKiranaServer(options = {}) {
  const dbPath = options.dbPath ?? process.env.DB_PATH ?? join(projectRoot, 'data', 'kiranabill.sqlite');
  const store = new KiranaSyncStore(dbPath);
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '5mb' }));

  const clients = new Set();

  function broadcastToShop(shopCode, senderDeviceId, payload) {
    const normalized = normalizeShopCode(shopCode);
    const serialized = JSON.stringify(payload);
    for (const client of clients) {
      if (
        client.shopCode === normalized &&
        client.deviceId !== senderDeviceId &&
        client.ws.readyState === 1
      ) {
        client.ws.send(serialized);
      }
    }
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, time: Date.now(), service: 'kiranabill-sync' });
  });

  app.get('/api/network-info', (req, res) => {
    const nets = networkInterfaces();
    const lanIps = [];
    for (const entries of Object.values(nets)) {
      if (!entries) continue;
      for (const info of entries) {
        if (info.family === 'IPv4' && !info.internal) {
          lanIps.push(info.address);
        }
      }
    }
    const addr = httpServer.address();
    const port = addr && typeof addr !== 'string' ? addr.port : Number(process.env.PORT ?? 3001);
    res.json({
      lanIps,
      port,
      host: req.get('host') ?? ''
    });
  });

  app.post('/api/whatsapp/send', async (req, res) => {
    try {
      const result = await dispatchWhatsAppPayload(req.body);
      res.status(result.status).json(result.json);
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'WhatsApp send failed'
      });
    }
  });

  app.get('/api/sync/:shopCode', (req, res) => {
    const sinceParam = Number(req.query.since ?? 0);
    const since = Number.isFinite(sinceParam) && sinceParam > 0 ? sinceParam : 0;
    const bundle = store.getBundle(req.params.shopCode, since);
    res.json(bundle);
  });

  app.post('/api/sync/:shopCode/push', (req, res) => {
    const shopCode = normalizeShopCode(req.params.shopCode);
    const body = req.body;
    const deviceId = typeof body?.deviceId === 'string' ? body.deviceId : 'unknown';
    const mutations = Array.isArray(body?.mutations) ? body.mutations : [];

    const result = store.applyMutations(shopCode, mutations);

    const hasChanges =
      result.changed.products.length > 0 ||
      result.changed.bills.length > 0 ||
      result.changed.customers.length > 0 ||
      result.changed.khataPayments.length > 0 ||
      result.changed.pendingPayments.length > 0 ||
      result.changed.expenses.length > 0 ||
      result.changed.settings !== null;

    if (hasChanges) {
      broadcastToShop(shopCode, deviceId, {
        type: 'sync_update',
        shopCode,
        senderDeviceId: deviceId,
        serverTime: result.serverTime,
        changed: result.changed
      });
    }

    res.json(result);
  });

  if (options.serveStatic !== false) {
    const distDir = join(projectRoot, 'dist');
    if (existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('/{*splat}', (req, res, next) => {
        if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
          next();
          return;
        }
        res.sendFile(join(distDir, 'index.html'));
      });
    }
  }

  const httpServer = createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws) => {
    const client = {
      ws,
      shopCode: 'KIRANA-101',
      deviceId: ''
    };
    clients.add(client);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'subscribe' && msg.shopCode) {
          client.shopCode = normalizeShopCode(msg.shopCode);
          client.deviceId = msg.deviceId ?? '';
          const peers = Array.from(clients).filter(
            (c) => c.shopCode === client.shopCode && c.ws.readyState === 1
          ).length;
          ws.send(
            JSON.stringify({
              type: 'subscribed',
              shopCode: client.shopCode,
              activeDevices: peers,
              serverTime: Date.now()
            })
          );
          broadcastToShop(client.shopCode, client.deviceId, {
            type: 'peer_presence',
            shopCode: client.shopCode,
            activeDevices: peers
          });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => {
      clients.delete(client);
    });
  });

  return {
    app,
    httpServer,
    wss,
    store,
    close: () =>
      new Promise((resolveClose) => {
        for (const client of clients) {
          client.ws.terminate();
        }
        clients.clear();
        wss.close(() => {
          httpServer.close(() => {
            store.close();
            resolveClose();
          });
        });
      })
  };
}

const isEntrypoint =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  const port = Number(process.env.PORT ?? 3001);
  const handle = createKiranaServer({ serveStatic: true });
  handle.httpServer.listen(port, '0.0.0.0', () => {
    console.log(`KiranaBill sync server listening on http://0.0.0.0:${port}`);
  });
}
