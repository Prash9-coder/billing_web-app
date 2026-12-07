export function normalizeShopCode(raw) {
  return (
    String(raw || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 24) || 'KIRANA-101'
  );
}

export function detectVercelBackendConfig(env = process.env) {
  const sbUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const sbKey = (
    env.SUPABASE_SERVICE_ROLE_KEY ||
    env.SUPABASE_ANON_KEY ||
    env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (sbUrl && sbKey) {
    return { kind: 'supabase', url: sbUrl, key: sbKey };
  }

  const kvUrl = (env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const kvToken = (env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (kvUrl && kvToken) {
    return { kind: 'kv', url: kvUrl, token: kvToken };
  }

  return { kind: 'none' };
}

export function createEmptyShopSnapshot() {
  return {
    products: {},
    bills: {},
    customers: {},
    khataPayments: {},
    pendingPayments: {},
    expenses: {},
    settings: null,
    appliedMutations: {}
  };
}

/**
 * Pure snapshot mutation engine matching server/db.js LWW + atomic stock/khata rules.
 * Used for Vercel KV / Upstash Redis cloud persistence.
 */
export function applyMutationsToShopSnapshot(existingSnapshot, mutations, nowTs = Date.now()) {
  const state = existingSnapshot
    ? {
        products: { ...(existingSnapshot.products || {}) },
        bills: { ...(existingSnapshot.bills || {}) },
        customers: { ...(existingSnapshot.customers || {}) },
        khataPayments: { ...(existingSnapshot.khataPayments || {}) },
        pendingPayments: { ...(existingSnapshot.pendingPayments || {}) },
        expenses: { ...(existingSnapshot.expenses || {}) },
        settings: existingSnapshot.settings || null,
        appliedMutations: { ...(existingSnapshot.appliedMutations || {}) }
      }
    : createEmptyShopSnapshot();

  const serverTime = nowTs;
  const ackIds = [];

  const changedProducts = new Map();
  const changedBills = new Map();
  const changedCustomers = new Map();
  const changedPayments = new Map();
  const changedPendingPayments = new Map();
  const changedExpenses = new Map();
  let changedSettings = null;

  for (const mut of Array.isArray(mutations) ? mutations : []) {
    if (!mut || !mut.id || !mut.entityType) continue;

    if (state.appliedMutations[mut.id]) {
      ackIds.push(mut.id);
      continue;
    }

    if (mut.entityType === 'product') {
      const incoming = mut.payload;
      const prev = state.products[incoming.id];
      if (!prev || incoming.updatedAt >= prev.updatedAt) {
        const normalized = { ...incoming, updatedAt: Math.max(incoming.updatedAt || 0, serverTime) };
        state.products[normalized.id] = normalized;
        changedProducts.set(normalized.id, normalized);
      }
    } else if (mut.entityType === 'bill') {
      const incoming = mut.payload;
      const prevBill = state.bills[incoming.id];

      if (!prevBill) {
        const saved = { ...incoming, updatedAt: Math.max(incoming.updatedAt || 0, serverTime) };
        state.bills[saved.id] = saved;
        changedBills.set(saved.id, saved);

        if (saved.status === 'completed') {
          for (const item of saved.items || []) {
            if (!item.productId || item.productId.startsWith('misc-')) continue;
            const prod = state.products[item.productId];
            if (prod) {
              const updatedProd = {
                ...prod,
                stock: Math.max(0, Number((prod.stock - item.qty).toFixed(3))),
                updatedAt: Math.max((prod.updatedAt || 0) + 1, serverTime)
              };
              state.products[updatedProd.id] = updatedProd;
              changedProducts.set(updatedProd.id, updatedProd);
            }
          }

          if (saved.udhaarAmount > 0 && saved.customerId && state.customers[saved.customerId]) {
            const cust = state.customers[saved.customerId];
            const updatedCust = {
              ...cust,
              balance: Number((cust.balance + saved.udhaarAmount).toFixed(2)),
              updatedAt: Math.max((cust.updatedAt || 0) + 1, serverTime)
            };
            state.customers[updatedCust.id] = updatedCust;
            changedCustomers.set(updatedCust.id, updatedCust);
          }
        }
      } else if (prevBill.status === 'completed' && incoming.status === 'voided') {
        const voided = {
          ...prevBill,
          status: 'voided',
          updatedAt: Math.max(incoming.updatedAt || 0, serverTime)
        };
        state.bills[voided.id] = voided;
        changedBills.set(voided.id, voided);

        for (const item of voided.items || []) {
          if (!item.productId || item.productId.startsWith('misc-')) continue;
          const prod = state.products[item.productId];
          if (prod) {
            const updatedProd = {
              ...prod,
              stock: Number((prod.stock + item.qty).toFixed(3)),
              updatedAt: Math.max((prod.updatedAt || 0) + 1, serverTime)
            };
            state.products[updatedProd.id] = updatedProd;
            changedProducts.set(updatedProd.id, updatedProd);
          }
        }

        if (voided.udhaarAmount > 0 && voided.customerId && state.customers[voided.customerId]) {
          const cust = state.customers[voided.customerId];
          const updatedCust = {
            ...cust,
            balance: Math.max(0, Number((cust.balance - voided.udhaarAmount).toFixed(2))),
            updatedAt: Math.max((cust.updatedAt || 0) + 1, serverTime)
          };
          state.customers[updatedCust.id] = updatedCust;
          changedCustomers.set(updatedCust.id, updatedCust);
        }
      }
    } else if (mut.entityType === 'customer') {
      const incoming = mut.payload;
      const prev = state.customers[incoming.id];
      if (!prev) {
        const saved = { ...incoming, updatedAt: Math.max(incoming.updatedAt || 0, serverTime) };
        state.customers[saved.id] = saved;
        changedCustomers.set(saved.id, saved);
      } else if ((incoming.updatedAt || 0) >= (prev.updatedAt || 0)) {
        const merged = {
          ...prev,
          name: incoming.name,
          phone: incoming.phone,
          notes: incoming.notes,
          deleted: incoming.deleted,
          updatedAt: Math.max(incoming.updatedAt || 0, serverTime)
        };
        state.customers[merged.id] = merged;
        changedCustomers.set(merged.id, merged);
      }
    } else if (mut.entityType === 'khata_payment') {
      const incoming = mut.payload;
      if (!state.khataPayments[incoming.id]) {
        state.khataPayments[incoming.id] = incoming;
        changedPayments.set(incoming.id, incoming);
        if (incoming.customerId && state.customers[incoming.customerId]) {
          const cust = state.customers[incoming.customerId];
          const updatedCust = {
            ...cust,
            balance: Math.max(0, Number((cust.balance - incoming.amount).toFixed(2))),
            updatedAt: Math.max((cust.updatedAt || 0) + 1, serverTime)
          };
          state.customers[updatedCust.id] = updatedCust;
          changedCustomers.set(updatedCust.id, updatedCust);
        }
      }
    } else if (mut.entityType === 'pending_payment') {
      const incoming = mut.payload;
      const prev = state.pendingPayments[incoming.id];
      if (!prev || (incoming.updatedAt || 0) >= (prev.updatedAt || 0)) {
        const normalized = { ...incoming, updatedAt: Math.max(incoming.updatedAt || 0, serverTime) };
        state.pendingPayments[normalized.id] = normalized;
        changedPendingPayments.set(normalized.id, normalized);
      }
    } else if (mut.entityType === 'expense') {
      const incoming = mut.payload;
      const prev = state.expenses[incoming.id];
      if (!prev || (incoming.updatedAt || 0) >= (prev.updatedAt || 0)) {
        const normalized = { ...incoming, updatedAt: Math.max(incoming.updatedAt || 0, serverTime) };
        state.expenses[normalized.id] = normalized;
        changedExpenses.set(normalized.id, normalized);
      }
    } else if (mut.entityType === 'settings') {
      const incoming = mut.payload;
      const incomingUpdated = incoming.updatedAt ?? serverTime;
      if (!state.settings || incomingUpdated >= (state.settings.updatedAt || 0)) {
        const profile = {
          shopName: incoming.shopName,
          shopNameTe: incoming.shopNameTe,
          ownerPhone: incoming.ownerPhone,
          shopAddress: incoming.shopAddress,
          upiId: incoming.upiId,
          upiPayeeName: incoming.upiPayeeName,
          ownerPin: incoming.ownerPin ?? '',
          updatedAt: Math.max(incomingUpdated, serverTime)
        };
        state.settings = profile;
        changedSettings = profile;
      }
    }

    state.appliedMutations[mut.id] = serverTime;
    ackIds.push(mut.id);
  }

  // Cap appliedMutations history to latest 2000 entries to keep Redis JSON small
  const mutEntries = Object.entries(state.appliedMutations);
  if (mutEntries.length > 2000) {
    mutEntries.sort((a, b) => b[1] - a[1]);
    state.appliedMutations = Object.fromEntries(mutEntries.slice(0, 1500));
  }

  return {
    snapshot: state,
    response: {
      ok: true,
      serverTime,
      ackIds,
      changed: {
        products: Array.from(changedProducts.values()),
        bills: Array.from(changedBills.values()),
        customers: Array.from(changedCustomers.values()),
        khataPayments: Array.from(changedPayments.values()),
        pendingPayments: Array.from(changedPendingPayments.values()),
        expenses: Array.from(changedExpenses.values()),
        settings: changedSettings
      }
    }
  };
}

export function extractBundleSince(snapshot, since = 0, nowTs = Date.now()) {
  const s = snapshot || createEmptyShopSnapshot();
  const minTs = Number.isFinite(since) && since > 0 ? since : 0;

  return {
    serverTime: nowTs,
    products: Object.values(s.products || {}).filter((x) => (x.updatedAt || 0) >= minTs),
    bills: Object.values(s.bills || {})
      .filter((x) => (x.updatedAt || 0) >= minTs)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, 1000),
    customers: Object.values(s.customers || {}).filter((x) => (x.updatedAt || 0) >= minTs),
    khataPayments: Object.values(s.khataPayments || {})
      .filter((x) => minTs === 0 || (x.createdAt || 0) >= minTs)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, 1000),
    pendingPayments: Object.values(s.pendingPayments || {}).filter((x) => (x.updatedAt || 0) >= minTs),
    expenses: Object.values(s.expenses || {}).filter((x) => (x.updatedAt || 0) >= minTs),
    settings: s.settings && (s.settings.updatedAt || 0) >= minTs ? s.settings : null
  };
}

// ---------- KV / Upstash REST Helpers ----------

async function kvCommand(cfg, commandArray) {
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(commandArray)
  });
  if (!res.ok) {
    throw new Error(`Cloud KV error (${res.status})`);
  }
  const json = await res.json();
  return json?.result;
}

// ---------- Supabase REST Helpers ----------

async function sbFetch(cfg, path, options = {}) {
  const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${cfg.key}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Supabase API error (${res.status}): ${txt.slice(0, 140)}`);
  }
  if (res.status === 204) return null;
  const txt = await res.text();
  return txt ? JSON.parse(txt) : null;
}

const NO_DB_ERROR =
  'No cloud database attached on Vercel. Connect Upstash Redis or Supabase in Vercel Storage, or configure Supabase Cloud in Setup -> 2-Device Sync.';

export async function handleVercelHealth(env = process.env) {
  const cfg = detectVercelBackendConfig(env);
  if (cfg.kind === 'none') {
    return {
      status: 200,
      json: {
        ok: false,
        needsDatabase: true,
        wsSupported: false,
        service: 'kiranabill-vercel',
        error: NO_DB_ERROR
      }
    };
  }
  return {
    status: 200,
    json: {
      ok: true,
      backend: cfg.kind,
      wsSupported: false,
      time: Date.now(),
      service: 'kiranabill-vercel'
    }
  };
}

export async function handleVercelSyncPull(rawShopCode, since = 0, env = process.env) {
  const cfg = detectVercelBackendConfig(env);
  if (cfg.kind === 'none') {
    return { status: 503, json: { ok: false, needsDatabase: true, error: NO_DB_ERROR } };
  }

  const shopCode = normalizeShopCode(rawShopCode);
  const minTs = Number.isFinite(Number(since)) && Number(since) > 0 ? Number(since) : 0;

  if (cfg.kind === 'kv') {
    const raw = await kvCommand(cfg, ['GET', `kiranabill:shop:${shopCode}`]);
    const snapshot = raw ? JSON.parse(raw) : createEmptyShopSnapshot();
    return { status: 200, json: extractBundleSince(snapshot, minTs) };
  }

  const enc = encodeURIComponent(shopCode);
  const [products, bills, customers, khataPayments, pendingPayments, expenses, settingsRows] =
    await Promise.all([
      sbFetch(cfg, `kirana_products?shop_code=eq.${enc}&updated_at=gte.${minTs}&select=data`),
      sbFetch(cfg, `kirana_bills?shop_code=eq.${enc}&updated_at=gte.${minTs}&select=data`),
      sbFetch(cfg, `kirana_customers?shop_code=eq.${enc}&updated_at=gte.${minTs}&select=data`),
      sbFetch(cfg, `kirana_khata_payments?shop_code=eq.${enc}&created_at=gte.${minTs}&select=data`),
      sbFetch(cfg, `kirana_pending_payments?shop_code=eq.${enc}&updated_at=gte.${minTs}&select=data`),
      sbFetch(cfg, `kirana_expenses?shop_code=eq.${enc}&updated_at=gte.${minTs}&select=data`),
      sbFetch(cfg, `kirana_settings?shop_code=eq.${enc}&updated_at=gte.${minTs}&select=data`)
    ]);

  return {
    status: 200,
    json: {
      serverTime: Date.now(),
      products: (products || []).map((r) => r.data),
      bills: (bills || []).map((r) => r.data),
      customers: (customers || []).map((r) => r.data),
      khataPayments: (khataPayments || []).map((r) => r.data),
      pendingPayments: (pendingPayments || []).map((r) => r.data),
      expenses: (expenses || []).map((r) => r.data),
      settings: settingsRows?.[0]?.data || null
    }
  };
}

export async function handleVercelSyncPush(rawShopCode, body, env = process.env) {
  const cfg = detectVercelBackendConfig(env);
  if (cfg.kind === 'none') {
    return { status: 503, json: { ok: false, needsDatabase: true, error: NO_DB_ERROR } };
  }

  const shopCode = normalizeShopCode(rawShopCode);
  const mutations = Array.isArray(body?.mutations) ? body.mutations : [];

  if (cfg.kind === 'kv') {
    const key = `kiranabill:shop:${shopCode}`;
    const raw = await kvCommand(cfg, ['GET', key]);
    const currentSnapshot = raw ? JSON.parse(raw) : createEmptyShopSnapshot();
    const { snapshot, response } = applyMutationsToShopSnapshot(currentSnapshot, mutations);
    if (mutations.length > 0) {
      await kvCommand(cfg, ['SET', key, JSON.stringify(snapshot)]);
    }
    return { status: 200, json: response };
  }

  // Supabase REST backend via env vars
  const serverTime = Date.now();
  const ackIds = [];
  const mergeHeaders = { Prefer: 'resolution=merge-duplicates,return=minimal' };

  for (const mut of mutations) {
    if (!mut || !mut.id || !mut.entityType || !mut.payload) continue;
    const stamped = Math.max(mut.payload.updatedAt || 0, serverTime);

    if (mut.entityType === 'product') {
      const p = { ...mut.payload, updatedAt: stamped };
      await sbFetch(cfg, 'kirana_products?on_conflict=shop_code,id', {
        method: 'POST',
        headers: mergeHeaders,
        body: JSON.stringify({ shop_code: shopCode, id: p.id, data: p, updated_at: p.updatedAt })
      });
    } else if (mut.entityType === 'bill') {
      const incoming = mut.payload;
      const existingRows = await sbFetch(
        cfg,
        `kirana_bills?shop_code=eq.${encodeURIComponent(shopCode)}&id=eq.${encodeURIComponent(incoming.id)}&select=data`
      );
      const existingBill = existingRows?.[0]?.data || null;
      const b = { ...incoming, updatedAt: stamped };
      await sbFetch(cfg, 'kirana_bills?on_conflict=shop_code,id', {
        method: 'POST',
        headers: mergeHeaders,
        body: JSON.stringify({
          shop_code: shopCode,
          id: b.id,
          data: b,
          created_at: b.createdAt,
          updated_at: b.updatedAt
        })
      });

      const encShop = encodeURIComponent(shopCode);
      if (!existingBill && b.status === 'completed') {
        for (const item of b.items || []) {
          if (!item.productId || item.productId.startsWith('misc-')) continue;
          const pRows = await sbFetch(
            cfg,
            `kirana_products?shop_code=eq.${encShop}&id=eq.${encodeURIComponent(item.productId)}&select=data`
          );
          const prod = pRows?.[0]?.data;
          if (prod) {
            const updatedProd = {
              ...prod,
              stock: Math.max(0, Number((prod.stock - item.qty).toFixed(3))),
              updatedAt: Math.max((prod.updatedAt || 0) + 1, stamped)
            };
            await sbFetch(cfg, 'kirana_products?on_conflict=shop_code,id', {
              method: 'POST',
              headers: mergeHeaders,
              body: JSON.stringify({
                shop_code: shopCode,
                id: updatedProd.id,
                data: updatedProd,
                updated_at: updatedProd.updatedAt
              })
            });
          }
        }
        if (b.udhaarAmount > 0 && b.customerId) {
          const cRows = await sbFetch(
            cfg,
            `kirana_customers?shop_code=eq.${encShop}&id=eq.${encodeURIComponent(b.customerId)}&select=data`
          );
          const cust = cRows?.[0]?.data;
          if (cust) {
            const updatedCust = {
              ...cust,
              balance: Number((cust.balance + b.udhaarAmount).toFixed(2)),
              updatedAt: Math.max((cust.updatedAt || 0) + 1, stamped)
            };
            await sbFetch(cfg, 'kirana_customers?on_conflict=shop_code,id', {
              method: 'POST',
              headers: mergeHeaders,
              body: JSON.stringify({
                shop_code: shopCode,
                id: updatedCust.id,
                data: updatedCust,
                updated_at: updatedCust.updatedAt
              })
            });
          }
        }
      } else if (existingBill?.status === 'completed' && b.status === 'voided') {
        for (const item of b.items || []) {
          if (!item.productId || item.productId.startsWith('misc-')) continue;
          const pRows = await sbFetch(
            cfg,
            `kirana_products?shop_code=eq.${encShop}&id=eq.${encodeURIComponent(item.productId)}&select=data`
          );
          const prod = pRows?.[0]?.data;
          if (prod) {
            const updatedProd = {
              ...prod,
              stock: Number((prod.stock + item.qty).toFixed(3)),
              updatedAt: Math.max((prod.updatedAt || 0) + 1, stamped)
            };
            await sbFetch(cfg, 'kirana_products?on_conflict=shop_code,id', {
              method: 'POST',
              headers: mergeHeaders,
              body: JSON.stringify({
                shop_code: shopCode,
                id: updatedProd.id,
                data: updatedProd,
                updated_at: updatedProd.updatedAt
              })
            });
          }
        }
        if (b.udhaarAmount > 0 && b.customerId) {
          const cRows = await sbFetch(
            cfg,
            `kirana_customers?shop_code=eq.${encShop}&id=eq.${encodeURIComponent(b.customerId)}&select=data`
          );
          const cust = cRows?.[0]?.data;
          if (cust) {
            const updatedCust = {
              ...cust,
              balance: Math.max(0, Number((cust.balance - b.udhaarAmount).toFixed(2))),
              updatedAt: Math.max((cust.updatedAt || 0) + 1, stamped)
            };
            await sbFetch(cfg, 'kirana_customers?on_conflict=shop_code,id', {
              method: 'POST',
              headers: mergeHeaders,
              body: JSON.stringify({
                shop_code: shopCode,
                id: updatedCust.id,
                data: updatedCust,
                updated_at: updatedCust.updatedAt
              })
            });
          }
        }
      }
    } else if (mut.entityType === 'customer') {
      const c = { ...mut.payload, updatedAt: stamped };
      await sbFetch(cfg, 'kirana_customers?on_conflict=shop_code,id', {
        method: 'POST',
        headers: mergeHeaders,
        body: JSON.stringify({ shop_code: shopCode, id: c.id, data: c, updated_at: c.updatedAt })
      });
    } else if (mut.entityType === 'khata_payment') {
      const kp = mut.payload;
      const encShop = encodeURIComponent(shopCode);
      const existingPay = await sbFetch(
        cfg,
        `kirana_khata_payments?shop_code=eq.${encShop}&id=eq.${encodeURIComponent(kp.id)}&select=id`
      );
      if (!existingPay || existingPay.length === 0) {
        await sbFetch(cfg, 'kirana_khata_payments?on_conflict=shop_code,id', {
          method: 'POST',
          headers: mergeHeaders,
          body: JSON.stringify({
            shop_code: shopCode,
            id: kp.id,
            data: kp,
            created_at: kp.createdAt || serverTime
          })
        });
        if (kp.customerId) {
          const cRows = await sbFetch(
            cfg,
            `kirana_customers?shop_code=eq.${encShop}&id=eq.${encodeURIComponent(kp.customerId)}&select=data`
          );
          const cust = cRows?.[0]?.data;
          if (cust) {
            const updatedCust = {
              ...cust,
              balance: Math.max(0, Number((cust.balance - kp.amount).toFixed(2))),
              updatedAt: Math.max((cust.updatedAt || 0) + 1, stamped)
            };
            await sbFetch(cfg, 'kirana_customers?on_conflict=shop_code,id', {
              method: 'POST',
              headers: mergeHeaders,
              body: JSON.stringify({
                shop_code: shopCode,
                id: updatedCust.id,
                data: updatedCust,
                updated_at: updatedCust.updatedAt
              })
            });
          }
        }
      }
    } else if (mut.entityType === 'pending_payment') {
      const pp = { ...mut.payload, updatedAt: stamped };
      await sbFetch(cfg, 'kirana_pending_payments?on_conflict=shop_code,id', {
        method: 'POST',
        headers: mergeHeaders,
        body: JSON.stringify({ shop_code: shopCode, id: pp.id, data: pp, updated_at: pp.updatedAt })
      });
    } else if (mut.entityType === 'expense') {
      const ex = { ...mut.payload, updatedAt: stamped };
      await sbFetch(cfg, 'kirana_expenses?on_conflict=shop_code,id', {
        method: 'POST',
        headers: mergeHeaders,
        body: JSON.stringify({ shop_code: shopCode, id: ex.id, data: ex, updated_at: ex.updatedAt })
      });
    } else if (mut.entityType === 'settings') {
      const st = { ...mut.payload, updatedAt: stamped };
      await sbFetch(cfg, 'kirana_settings?on_conflict=shop_code', {
        method: 'POST',
        headers: mergeHeaders,
        body: JSON.stringify({ shop_code: shopCode, data: st, updated_at: st.updatedAt })
      });
    }
    ackIds.push(mut.id);
  }

  return {
    status: 200,
    json: {
      ok: true,
      serverTime,
      ackIds,
      changed: {
        products: [],
        bills: [],
        customers: [],
        khataPayments: [],
        pendingPayments: [],
        expenses: [],
        settings: null
      }
    }
  };
}
