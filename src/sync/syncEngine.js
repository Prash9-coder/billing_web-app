import { db, ensureShopSettings, loadStarterCatalog } from '../db/localDb.js';

class KiranaSyncEngine {
  constructor() {
    this.ws = null;
    this.pollTimer = null;
    this.reconnectTimer = null;
    this.listeners = new Set();
    this.isSyncingNow = false;
    this.started = false;
    this.status = {
      state: 'offline',
      activeDevices: 1,
      pendingCount: 0,
      lastSyncedAt: 0
    };
  }

  subscribe(listener) {
    this.listeners.add(listener);
    listener(this.status);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(partial) {
    this.status = { ...this.status, ...partial };
    for (const listener of this.listeners) {
      listener(this.status);
    }
  }

  async start() {
    if (this.started) return;
    this.started = true;

    const settings = await ensureShopSettings();
    this.emit({ lastSyncedAt: settings.lastSyncedAt });

    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        void this.syncNow();
        void this.connectWebSocket();
      });
      window.addEventListener('offline', () => {
        this.emit({ state: 'offline', activeDevices: 1 });
      });
    }

    await this.syncNow();

    const localCount = await db.products.count();
    if (localCount === 0) {
      await loadStarterCatalog(true);
      await this.syncNow();
    }

    await this.connectWebSocket();

    const intervalMs = settings.syncMode === 'supabase' ? 5000 : 15000;
    this.pollTimer = setInterval(() => {
      void this.refreshPendingCount();
      void this.syncNow();
    }, intervalMs);
  }

  stop() {
    this.started = false;
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.pollTimer = null;
    this.reconnectTimer = null;
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  async refreshPendingCount() {
    const pendingCount = await db.outbox.count();
    this.emit({ pendingCount });
    return pendingCount;
  }

  resolveHttpBase(settings) {
    const custom = settings.serverUrl.trim().replace(/\/+$/, '');
    if (custom) return custom;
    if (typeof window !== 'undefined') return window.location.origin;
    return '';
  }

  resolveWsUrl(settings) {
    const base = this.resolveHttpBase(settings);
    if (!base) return '';
    return `${base.replace(/^http/, 'ws')}/ws`;
  }

  async reconnect() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    await this.syncNow(true);
    await this.connectWebSocket();
  }

  async connectWebSocket() {
    const settings = await ensureShopSettings();
    if (settings.syncMode !== 'builtin') {
      this.emit({ state: settings.syncMode === 'offline' ? 'offline' : 'connected', activeDevices: 1 });
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.emit({ state: 'offline' });
      return;
    }

    const wsUrl = this.resolveWsUrl(settings);
    if (!wsUrl) return;

    try {
      if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
        this.ws.close();
      }

      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'subscribe',
            shopCode: settings.shopCode,
            deviceId: settings.deviceId
          })
        );
        this.emit({ state: 'connected', errorMessage: undefined });
      };

      ws.onmessage = async (event) => {
        try {
          const msg = JSON.parse(String(event.data));
          if (msg.type === 'subscribed' || msg.type === 'peer_presence') {
            if (typeof msg.activeDevices === 'number') {
              this.emit({ activeDevices: msg.activeDevices });
            }
          } else if (msg.type === 'sync_update' && msg.changed) {
            await this.applyRemoteBundle({
              ...msg.changed,
              serverTime: msg.serverTime ?? Date.now()
            });
          }
        } catch {
          // Ignore malformed ws messages
        }
      };

      ws.onclose = () => {
        if (this.ws === ws) this.ws = null;
        if (!this.started) return;
        this.emit({ activeDevices: 1 });
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        this.reconnectTimer = setTimeout(() => {
          void this.connectWebSocket();
        }, 4000);
      };

      ws.onerror = () => {
        this.emit({ state: 'offline' });
      };
    } catch {
      this.emit({ state: 'offline' });
    }
  }

  async applyRemoteBundle(bundle) {
    const currentSettings = await ensureShopSettings();
    await db.transaction(
      'rw',
      [
        db.products,
        db.bills,
        db.customers,
        db.khataPayments,
        db.pendingPayments,
        db.expenses,
        db.settings
      ],
      async () => {
        for (const prod of bundle.products ?? []) {
          const local = await db.products.get(prod.id);
          if (!local || prod.updatedAt >= local.updatedAt) {
            await db.products.put(prod);
          }
        }

        for (const bill of bundle.bills ?? []) {
          const local = await db.bills.get(bill.id);
          if (!local || bill.updatedAt >= local.updatedAt) {
            await db.bills.put(bill);
          }
        }

        for (const cust of bundle.customers ?? []) {
          const local = await db.customers.get(cust.id);
          if (!local || cust.updatedAt >= local.updatedAt) {
            await db.customers.put(cust);
          }
        }

        for (const pay of bundle.khataPayments ?? []) {
          const local = await db.khataPayments.get(pay.id);
          if (!local) {
            await db.khataPayments.put(pay);
          }
        }

        for (const pending of bundle.pendingPayments ?? []) {
          const local = await db.pendingPayments.get(pending.id);
          if (!local || pending.updatedAt >= local.updatedAt) {
            await db.pendingPayments.put(pending);
          }
        }

        for (const exp of bundle.expenses ?? []) {
          const local = await db.expenses.get(exp.id);
          if (!local || exp.updatedAt >= local.updatedAt) {
            await db.expenses.put(exp);
          }
        }

        if (bundle.settings) {
          const profile = bundle.settings;
          const isOldDefault = profile.shopName === 'Sri Lakshmi Kirana Store';
          await db.settings.put({
            ...currentSettings,
            shopName: isOldDefault ? currentSettings.shopName : profile.shopName || currentSettings.shopName,
            shopNameTe: isOldDefault
              ? currentSettings.shopNameTe
              : profile.shopNameTe ?? currentSettings.shopNameTe,
            ownerPhone: profile.ownerPhone ?? currentSettings.ownerPhone,
            shopAddress: profile.shopAddress ?? currentSettings.shopAddress,
            upiId: profile.upiId ?? currentSettings.upiId,
            upiPayeeName: isOldDefault
              ? currentSettings.upiPayeeName
              : profile.upiPayeeName || currentSettings.upiPayeeName,
            ownerPin: profile.ownerPin ?? currentSettings.ownerPin,
            lastSyncedAt: bundle.serverTime
          });
        } else {
          await db.settings.update('default', { lastSyncedAt: bundle.serverTime });
        }
      }
    );
    this.emit({ lastSyncedAt: bundle.serverTime });
  }

  async syncNow(fullPull = false) {
    if (this.isSyncingNow) return;
    const settings = await ensureShopSettings();
    const pendingCount = await db.outbox.count();
    this.emit({ pendingCount });

    if (settings.syncMode === 'offline') {
      this.emit({ state: 'offline' });
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.emit({ state: 'offline' });
      return;
    }

    this.isSyncingNow = true;
    this.emit({ state: 'syncing' });

    try {
      if (settings.syncMode === 'builtin') {
        await this.syncBuiltin(settings, fullPull);
      } else if (settings.syncMode === 'supabase') {
        await this.syncSupabase(settings, fullPull);
      }
      const remaining = await db.outbox.count();
      this.emit({
        state: 'connected',
        pendingCount: remaining,
        errorMessage: undefined
      });
    } catch (err) {
      this.emit({
        state: 'offline',
        errorMessage: err instanceof Error ? err.message : 'Sync unreachable'
      });
    } finally {
      this.isSyncingNow = false;
    }
  }

  async syncBuiltin(settings, fullPull) {
    const base = this.resolveHttpBase(settings);
    const code = encodeURIComponent(settings.shopCode);

    const outboxItems = await db.outbox.orderBy('createdAt').toArray();
    if (outboxItems.length > 0) {
      const pushRes = await fetch(`${base}/api/sync/${code}/push`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId: settings.deviceId,
          mutations: outboxItems
        })
      });
      if (!pushRes.ok) throw new Error(`Push failed (${pushRes.status})`);
      const pushJson = await pushRes.json();
      if (Array.isArray(pushJson.ackIds) && pushJson.ackIds.length > 0) {
        await db.outbox.bulkDelete(pushJson.ackIds);
      }
      if (pushJson.changed) {
        await this.applyRemoteBundle({
          ...pushJson.changed,
          serverTime: pushJson.serverTime ?? Date.now()
        });
      }
    }

    const since = fullPull || settings.lastSyncedAt === 0 ? 0 : Math.max(0, settings.lastSyncedAt - 2000);
    const pullRes = await fetch(`${base}/api/sync/${code}?since=${since}`);
    if (!pullRes.ok) throw new Error(`Pull failed (${pullRes.status})`);
    const bundle = await pullRes.json();
    await this.applyRemoteBundle(bundle);
  }

  async syncSupabase(settings, fullPull) {
    const sbUrl = settings.supabaseUrl?.trim().replace(/\/+$/, '');
    const sbKey = settings.supabaseAnonKey?.trim();
    if (!sbUrl || !sbKey) {
      throw new Error('Configure Supabase URL and Anon Key in Settings');
    }

    const headers = {
      apikey: sbKey,
      Authorization: `Bearer ${sbKey}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates'
    };

    const shopCode = settings.shopCode.trim().toUpperCase();
    const outboxItems = await db.outbox.orderBy('createdAt').toArray();

    for (const mut of outboxItems) {
      if (mut.entityType === 'product') {
        const p = mut.payload;
        await fetch(`${sbUrl}/rest/v1/kirana_products`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ shop_code: shopCode, id: p.id, data: p, updated_at: p.updatedAt })
        });
      } else if (mut.entityType === 'bill') {
        const b = mut.payload;
        await fetch(`${sbUrl}/rest/v1/kirana_bills`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            shop_code: shopCode,
            id: b.id,
            data: b,
            created_at: b.createdAt,
            updated_at: b.updatedAt
          })
        });
        for (const item of b.items) {
          if (!item.productId || item.productId.startsWith('misc-')) continue;
          const prod = await db.products.get(item.productId);
          if (prod) {
            await fetch(`${sbUrl}/rest/v1/kirana_products`, {
              method: 'POST',
              headers,
              body: JSON.stringify({ shop_code: shopCode, id: prod.id, data: prod, updated_at: prod.updatedAt })
            });
          }
        }
        if (b.customerId) {
          const cust = await db.customers.get(b.customerId);
          if (cust) {
            await fetch(`${sbUrl}/rest/v1/kirana_customers`, {
              method: 'POST',
              headers,
              body: JSON.stringify({ shop_code: shopCode, id: cust.id, data: cust, updated_at: cust.updatedAt })
            });
          }
        }
      } else if (mut.entityType === 'pending_payment') {
        const pp = mut.payload;
        await fetch(`${sbUrl}/rest/v1/kirana_pending_payments`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ shop_code: shopCode, id: pp.id, data: pp, updated_at: pp.updatedAt })
        });
      } else if (mut.entityType === 'expense') {
        const ex = mut.payload;
        await fetch(`${sbUrl}/rest/v1/kirana_expenses`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ shop_code: shopCode, id: ex.id, data: ex, updated_at: ex.updatedAt })
        });
      } else if (mut.entityType === 'customer') {
        const c = mut.payload;
        await fetch(`${sbUrl}/rest/v1/kirana_customers`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ shop_code: shopCode, id: c.id, data: c, updated_at: c.updatedAt })
        });
      } else if (mut.entityType === 'khata_payment') {
        const kp = mut.payload;
        await fetch(`${sbUrl}/rest/v1/kirana_khata_payments`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ shop_code: shopCode, id: kp.id, data: kp, created_at: kp.createdAt })
        });
        const cust = await db.customers.get(kp.customerId);
        if (cust) {
          await fetch(`${sbUrl}/rest/v1/kirana_customers`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ shop_code: shopCode, id: cust.id, data: cust, updated_at: cust.updatedAt })
          });
        }
      }
      await db.outbox.delete(mut.id);
    }

    const since = fullPull || settings.lastSyncedAt === 0 ? 0 : Math.max(0, settings.lastSyncedAt - 2000);
    const [pRes, bRes, cRes, kRes, ppRes, eRes] = await Promise.all([
      fetch(`${sbUrl}/rest/v1/kirana_products?shop_code=eq.${encodeURIComponent(shopCode)}&updated_at=gte.${since}&select=data`, { headers }),
      fetch(`${sbUrl}/rest/v1/kirana_bills?shop_code=eq.${encodeURIComponent(shopCode)}&updated_at=gte.${since}&select=data`, { headers }),
      fetch(`${sbUrl}/rest/v1/kirana_customers?shop_code=eq.${encodeURIComponent(shopCode)}&updated_at=gte.${since}&select=data`, { headers }),
      fetch(`${sbUrl}/rest/v1/kirana_khata_payments?shop_code=eq.${encodeURIComponent(shopCode)}&created_at=gte.${since}&select=data`, { headers }),
      fetch(`${sbUrl}/rest/v1/kirana_pending_payments?shop_code=eq.${encodeURIComponent(shopCode)}&updated_at=gte.${since}&select=data`, { headers }),
      fetch(`${sbUrl}/rest/v1/kirana_expenses?shop_code=eq.${encodeURIComponent(shopCode)}&updated_at=gte.${since}&select=data`, { headers })
    ]);

    if (!pRes.ok || !bRes.ok || !cRes.ok || !kRes.ok || !ppRes.ok || !eRes.ok) {
      throw new Error('Supabase pull failed (check URL, Key & schema.sql tables)');
    }

    const [pRows, bRows, cRows, kRows, ppRows, eRows] = await Promise.all([
      pRes.json(),
      bRes.json(),
      cRes.json(),
      kRes.json(),
      ppRes.json(),
      eRes.json()
    ]);

    await this.applyRemoteBundle({
      serverTime: Date.now(),
      products: pRows.map((r) => r.data),
      bills: bRows.map((r) => r.data),
      customers: cRows.map((r) => r.data),
      khataPayments: kRows.map((r) => r.data),
      pendingPayments: ppRows.map((r) => r.data),
      expenses: eRows.map((r) => r.data),
      settings: null
    });
  }

  async testConnection(settings) {
    if (settings.syncMode === 'offline') {
      return { ok: true, message: 'Offline Device Only mode active.' };
    }
    if (settings.syncMode === 'supabase') {
      const sbUrl = settings.supabaseUrl?.trim().replace(/\/+$/, '');
      const sbKey = settings.supabaseAnonKey?.trim();
      if (!sbUrl || !sbKey) {
        return { ok: false, message: 'Enter Supabase Project URL and Anon Key first.' };
      }
      const res = await fetch(`${sbUrl}/rest/v1/kirana_products?select=id&limit=1`, {
        headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}` }
      });
      if (!res.ok) {
        return {
          ok: false,
          message: `Supabase error (${res.status}): Make sure supabase/schema.sql has been run.`
        };
      }
      return { ok: true, message: 'Supabase Cloud connected & tables verified!' };
    }
    const base = this.resolveHttpBase(settings);
    const res = await fetch(`${base}/api/health`);
    if (!res.ok) {
      return { ok: false, message: `Server unreachable (${res.status})` };
    }
    const json = await res.json().catch(() => null);
    if (!json?.ok) {
      return {
        ok: false,
        message: 'Built-in sync API not found here (if on Vercel, switch Sync Backend to Supabase Cloud).'
      };
    }
    return { ok: true, message: 'Built-in Sync Server connected!' };
  }
}

export const syncEngine = new KiranaSyncEngine();
